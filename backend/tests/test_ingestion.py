from datetime import date

from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import Application, RevenueRecord, Workspace
from app.services.ingestion import ingest_revenue


def _rec(ref: str, amount: int = 1000) -> dict:
    return dict(
        application_id=None,
        store="app_store",
        kind="purchase",
        transaction_ref=ref,
        occurred_on=date(2020, 1, 1),
        amount_minor=amount,
        fee_minor=150,
        currency="USD",
    )


def test_same_transaction_from_two_integrations_is_stored_once(client):
    ws_id = client.get("/api/auth/me").json()["workspaces"][0]["id"]
    with SessionLocal() as db:
        ws = db.get(Workspace, ws_id)
        app = db.scalar(select(Application).where(Application.workspace_id == ws.id))
        rows = [{**_rec(f"test:txn:{i}"), "application_id": app.id} for i in range(5)]
        first = ingest_revenue(db, ws.id, "app_store_connect", rows, is_demo=False)
        second = ingest_revenue(db, ws.id, "revenuecat", rows, is_demo=False)
        db.commit()
        assert (first.inserted, first.duplicates) == (5, 0)
        assert (second.inserted, second.duplicates) == (0, 5)
        count = db.scalar(
            select(func.count())
            .select_from(RevenueRecord)
            .where(RevenueRecord.transaction_ref.like("test:txn:%"))
        )
        assert count == 5
        stored = db.scalars(
            select(RevenueRecord.provider).where(RevenueRecord.transaction_ref == "test:txn:0")
        )
        assert list(stored) == ["app_store_connect"]  # store-native record wins


def test_duplicates_within_one_batch_are_skipped(client):
    ws_id = client.get("/api/auth/me").json()["workspaces"][0]["id"]
    with SessionLocal() as db:
        ws = db.get(Workspace, ws_id)
        app = db.scalar(select(Application).where(Application.workspace_id == ws.id))
        rows = [{**_rec("test:dup"), "application_id": app.id}] * 3
        stats = ingest_revenue(db, ws.id, "stripe", rows, is_demo=False)
        db.rollback()
        assert (stats.inserted, stats.duplicates) == (1, 2)


def test_demo_seed_reconciles_revenuecat(client):
    rc = next(i for i in client.get("/api/integrations").json() if i["provider"] == "revenuecat")
    assert rc["last_sync"]["records_inserted"] == 0
    assert rc["last_sync"]["duplicates_skipped"] > 0


def test_demo_sync_is_idempotent(client):
    before = client.get("/api/analytics/revenue?preset=30d").json()["kpis"][0]["value"]
    res = client.post("/api/integrations/app_store_connect/sync").json()
    assert res["last_sync"]["records_inserted"] == 0
    assert res["last_sync"]["duplicates_skipped"] == res["last_sync"]["records_received"] > 0
    after = client.get("/api/analytics/revenue?preset=30d").json()["kpis"][0]["value"]
    assert before == after
