"""SDK ingest, the Pro modules (users, premium, sources, feedback, crashes, logs, push) and billing."""

import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta

import httpx
import pytest
from sqlalchemy import func, select

from app.api.billing import verify_signature
from app.config import get_settings
from app.db import SessionLocal
from app.models import AppEvent, AppUser, CrashGroup, LogEntry, PushCampaign, PushDevice, Workspace
from app.services.audience import crash_fingerprint, purge_old_data
from tests.test_live import _sa_json


def _ws_id(c) -> int:
    return c.get("/api/settings").json()["workspace"]["id"]


def _set_plan(c, plan: str) -> None:
    with SessionLocal() as db:
        db.get(Workspace, _ws_id(c)).plan = plan
        db.commit()


@pytest.fixture()
def pro(client):
    _set_plan(client, "pro")
    yield client
    _set_plan(client, "free")


def _new_app(c, name="SDK App") -> tuple[int, str]:
    r = c.post(
        "/api/applications", json={"name": name, "platforms": ["ios", "android"], "category": "Utilities"}
    )
    assert r.status_code == 201, r.text
    app_id = r.json()["id"]
    sdk = c.get(f"/api/applications/{app_id}/sdk").json()
    assert sdk["ingest_key"].startswith("dpk_")
    return app_id, sdk["ingest_key"]


def test_free_plan_locks_pro_modules(client):
    assert client.get("/api/settings").json()["plan"]["effective_plan"] == "free"
    for path in (
        "/api/audience/users",
        "/api/audience/premium",
        "/api/feedback",
        "/api/crashes",
        "/api/logs",
    ):
        r = client.get(path)
        assert r.status_code == 402, path
    assert client.get("/api/push/campaigns").status_code == 402
    # Free plans still get their SDK key, so data is collected before upgrading.
    assert client.get("/api/applications").status_code == 200


def test_default_plan_pro_unlocks_everything(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "default_plan", "pro")
    assert client.get("/api/audience/users").status_code == 200
    assert client.get("/api/billing").json()["managed_by_server"] is True


def test_demo_workspace_has_demo_audience(pro):
    stats = pro.get("/api/audience/stats").json()
    assert stats["total"] > 50 and stats["active"] > 0 and stats["pro"] > 0
    assert len(stats["daily"]) == 30 and any(d["active"] for d in stats["daily"])
    users = pro.get("/api/audience/users", params={"per_page": 5}).json()
    assert users["total"] == stats["total"] and len(users["items"]) == 5
    assert all(u["is_demo"] for u in users["items"])
    profile = pro.get(f"/api/audience/users/{users['items'][0]['id']}").json()
    assert "events" in profile and "properties" in profile
    assert pro.get("/api/audience/premium").json()["premium_count"] > 0
    sources = pro.get("/api/audience/sources").json()
    assert {r["source"] for r in sources["rows"]} & {"instagram", "tiktok", "store_search"}
    assert pro.get("/api/audience/deleted").json()["total"] > 0
    crashes = pro.get("/api/crashes", params={"status": "all"}).json()
    assert crashes["items"] and crashes["items"][0]["users_affected"] > 0
    assert pro.get("/api/feedback").json()["counts"]["new"] > 0
    assert pro.get("/api/logs").json()["items"]
    assert pro.get("/api/push/campaigns").json()[0]["status"] == "demo"


def test_ingest_flow(pro, anon):
    app_id, key = _new_app(pro)
    h = {"X-DevPulse-Key": key}
    ctx = {"user_id": "u-42", "platform": "android", "app_version": "1.2.0", "device": "Pixel 8"}
    r = anon.post(
        "/api/ingest/v1/identify",
        headers=h,
        json={**ctx, "email": "x@example.com", "name": "Xan", "source": "tiktok", "country": "az",
              "premium": {"active": True, "source": "trial"}},
    )  # fmt: skip
    assert r.status_code == 202, r.text
    # The first source is kept.
    anon.post("/api/ingest/v1/identify", headers=h, json={**ctx, "source": "instagram"})
    r = anon.post(
        "/api/ingest/v1/events",
        headers=h,
        json={**ctx, "events": [{"name": "session_start"}, {"name": "item_saved", "properties": {"n": 1}}]},
    )
    assert r.json() == {"accepted": 2}
    crash = {**ctx, "message": "NullPointerException: x was null at 0x1f", "stack_trace": "at A.b(A.kt:10)"}
    g1 = anon.post("/api/ingest/v1/crash", headers=h, json=crash).json()["group"]
    g2 = anon.post(
        "/api/ingest/v1/crash",
        headers=h,
        json={**crash, "message": "NullPointerException: x was null at 0x2a"},
    ).json()["group"]
    assert g1 == g2
    anon.post("/api/ingest/v1/logs", headers=h, json={**ctx, "logs": [{"level": "error", "message": "boom"}]})
    anon.post(
        "/api/ingest/v1/feedback",
        headers=h,
        json={**ctx, "message": "Great", "category": "praise", "rating": 5},
    )
    anon.post("/api/ingest/v1/push-token", headers=h, json={**ctx, "token": "fcm-token-abcdef"})

    users = pro.get("/api/audience/users", params={"app_id": app_id}).json()["items"]
    assert len(users) == 1
    u = users[0]
    assert (u["source"], u["country"], u["premium"], u["premium_source"]) == ("tiktok", "AZ", True, "trial")
    profile = pro.get(f"/api/audience/users/{u['id']}").json()
    assert profile["sessions"] == 1 and profile["push_devices"] == 1 and len(profile["crashes"]) == 2
    crashes = pro.get("/api/crashes", params={"app_id": app_id}).json()["items"]
    assert crashes[0]["occurrences"] == 2 and crashes[0]["users_affected"] == 1
    detail = pro.get(f"/api/crashes/{crashes[0]['id']}").json()
    assert detail["events"][0]["stack_trace"] == "at A.b(A.kt:10)"
    assert pro.patch(f"/api/crashes/{g1}", json={"resolved": True}).json()["resolved"] is True
    assert pro.get("/api/crashes", params={"app_id": app_id}).json()["items"] == []
    fb = pro.get("/api/feedback", params={"app_id": app_id}).json()
    assert fb["items"][0]["rating"] == 5 and fb["average_rating"] == 5
    pro.patch(f"/api/feedback/{fb['items'][0]['id']}", json={"status": "resolved"})
    assert pro.get("/api/feedback", params={"app_id": app_id, "status": "resolved"}).json()["items"]
    logs = pro.get("/api/logs", params={"app_id": app_id, "level": "error"}).json()
    assert logs["items"][0]["message"] == "boom" and logs["items"][0]["user"] == "Xan"
    assert pro.request("DELETE", "/api/logs", params={"app_id": app_id}).json() == {"deleted": 1}

    # Account deletion from the app erases personal data and push tokens, keeps a counted record.
    anon.post("/api/ingest/v1/delete-user", headers=h, json={"user_id": "u-42", "reason": "too_expensive"})
    assert pro.get("/api/audience/users", params={"app_id": app_id}).json()["total"] == 0
    deleted = pro.get("/api/audience/deleted", params={"app_id": app_id}).json()
    assert deleted["total"] == 1 and deleted["by_reason"] == {"too_expensive": 1}
    with SessionLocal() as db:
        row = db.get(AppUser, u["id"])
        assert (row.email, row.name, row.external_id) == ("", "", f"deleted:{u['id']}")
        assert (
            db.scalar(select(func.count()).select_from(PushDevice).where(PushDevice.app_user_id == row.id))
            == 0
        )

    # Rotating the key invalidates the old one.
    new_key = pro.post(f"/api/applications/{app_id}/sdk/rotate").json()["ingest_key"]
    assert new_key != key
    assert anon.post("/api/ingest/v1/events", headers=h, json={"events": [{"name": "x"}]}).status_code == 401
    pro.delete(f"/api/applications/{app_id}")


def test_ingest_cors_and_validation(anon, pro):
    r = anon.options(
        "/api/ingest/v1/events",
        headers={"Origin": "https://myapp.example", "Access-Control-Request-Method": "POST"},
    )
    assert r.status_code == 204 and r.headers["access-control-allow-origin"] == "*"
    app_id, key = _new_app(pro, "CORS App")
    r = anon.post(
        "/api/ingest/v1/events",
        headers={"X-DevPulse-Key": key, "Origin": "https://myapp.example"},
        json={"events": [{"name": "x"}] * 101},
    )
    assert r.status_code == 422 and r.headers["access-control-allow-origin"] == "*"
    pro.delete(f"/api/applications/{app_id}")


def test_audience_is_isolated_between_workspaces(pro, make_user):
    app_id, key = _new_app(pro, "Private App")
    pro.post("/api/ingest/v1/identify", headers={"X-DevPulse-Key": key}, json={"user_id": "secret-user"})
    uid = pro.get("/api/audience/users", params={"app_id": app_id}).json()["items"][0]["id"]
    other = make_user("Mallory")
    _set_plan(other, "pro")
    assert other.get(f"/api/audience/users/{uid}").status_code == 404
    assert other.get("/api/audience/users", params={"app_id": app_id}).status_code == 404
    assert other.get(f"/api/applications/{app_id}/sdk").status_code == 404
    pro.delete(f"/api/applications/{app_id}")


def test_crash_fingerprint_ignores_addresses_and_line_numbers():
    a = crash_fingerprint("Error: bad 0x1f", "at f (a.js:10:3)\nat g (a.js:20:1)")
    b = crash_fingerprint("Error: bad 0x2e", "at f (a.js:11:3)\nat g (a.js:21:1)")
    c = crash_fingerprint("TypeError: other", "at f (a.js:10:3)")
    assert a[0] == b[0] != c[0]


def test_push_campaign_sends_and_drops_dead_tokens(pro, anon, monkeypatch):
    app_id, key = _new_app(pro, "Push App")
    h = {"X-DevPulse-Key": key}
    for i, tok in enumerate(("token-alive-123", "token-dead-4567")):
        anon.post("/api/ingest/v1/push-token", headers=h, json={"user_id": f"p{i}", "token": tok})
    r = pro.post("/api/push/campaigns", json={"application_id": app_id, "title": "Hi", "body": "There"})
    assert r.status_code == 409  # no Firebase credential yet
    bad = pro.put(f"/api/applications/{app_id}/push", json={"service_account_json": "{}"})
    assert bad.status_code == 422
    sa = json.loads(_sa_json())
    sa["project_id"] = "my-fcm"
    r = pro.put(f"/api/applications/{app_id}/push", json={"service_account_json": json.dumps(sa)})
    assert r.status_code == 200 and r.json()["push_project"] == "my-fcm"
    assert "private_key" not in r.text

    sent = []

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "ya29.x"})
        assert req.url.path == "/v1/projects/my-fcm/messages:send"
        body = json.loads(req.content)["message"]
        sent.append(body["token"])
        if body["token"] == "token-dead-4567":
            return httpx.Response(
                404, json={"error": {"status": "NOT_FOUND", "details": [{"errorCode": "UNREGISTERED"}]}}
            )
        return httpx.Response(200, json={"name": "projects/my-fcm/messages/1"})

    monkeypatch.setattr(
        "app.services.push.make_http_client", lambda: httpx.Client(transport=httpx.MockTransport(handler))
    )
    size = pro.get("/api/push/audience", params={"application_id": app_id}).json()
    assert size == {"users": 2, "devices": 2, "push_configured": True}
    r = pro.post("/api/push/campaigns", json={"application_id": app_id, "title": "Hi", "body": "There"})
    assert r.status_code == 202, r.text
    camp = next(c for c in pro.get("/api/push/campaigns", params={"app_id": app_id}).json())
    assert (camp["status"], camp["delivered"], camp["failed"], camp["recipients"]) == ("sent", 1, 1, 2)
    assert sorted(sent) == ["token-alive-123", "token-dead-4567"]
    with SessionLocal() as db:
        tokens = db.scalars(select(PushDevice.token).where(PushDevice.application_id == app_id)).all()
    assert tokens == ["token-alive-123"]
    demo_app = next(a for a in pro.get("/api/applications").json() if a["is_demo"])
    assert (
        pro.post(
            "/api/push/campaigns", json={"application_id": demo_app["id"], "title": "a", "body": "b"}
        ).status_code
        == 409
    )
    pro.delete(f"/api/applications/{app_id}")


def _signed(payload: dict, secret: str, ts: int | None = None) -> tuple[bytes, str]:
    raw = json.dumps(payload).encode()
    ts = ts or int(time.time())
    sig = hmac.new(secret.encode(), f"{ts}.".encode() + raw, hashlib.sha256).hexdigest()
    return raw, f"t={ts},v1={sig}"


def test_billing_webhook_sets_plan(client, anon, monkeypatch):
    cfg = get_settings()
    monkeypatch.setattr(cfg, "billing_stripe_webhook_secret", "whsec_test")
    ws_id = _ws_id(client)
    raw, sig = _signed(
        {"type": "checkout.session.completed",
         "data": {"object": {"client_reference_id": str(ws_id), "customer": "cus_1", "subscription": "sub_1"}}},
        "whsec_test",
    )  # fmt: skip
    assert (
        anon.post("/api/billing/webhook", content=raw, headers={"Stripe-Signature": "t=1,v1=bad"}).status_code
        == 400
    )
    assert (
        anon.post("/api/billing/webhook", content=raw, headers={"Stripe-Signature": sig}).status_code == 200
    )
    assert client.get("/api/billing").json()["effective_plan"] == "pro"
    end = int((datetime.now() + timedelta(days=30)).timestamp())
    raw, sig = _signed(
        {"type": "customer.subscription.updated",
         "data": {"object": {"id": "sub_1", "customer": "cus_1", "status": "active",
                             "items": {"data": [{"current_period_end": end}]}}}},
        "whsec_test",
    )  # fmt: skip
    anon.post("/api/billing/webhook", content=raw, headers={"Stripe-Signature": sig})
    assert client.get("/api/billing").json()["plan_until"] is not None
    raw, sig = _signed(
        {"type": "customer.subscription.deleted",
         "data": {"object": {"id": "sub_1", "customer": "cus_1", "status": "canceled"}}},
        "whsec_test",
    )  # fmt: skip
    anon.post("/api/billing/webhook", content=raw, headers={"Stripe-Signature": sig})
    assert client.get("/api/billing").json()["effective_plan"] == "free"
    with SessionLocal() as db:
        ws = db.get(Workspace, ws_id)
        ws.stripe_customer_id = ws.stripe_subscription_id = None
        db.commit()


def test_signature_rejects_old_timestamps():
    raw, sig = _signed({"a": 1}, "s", ts=1_000)
    assert verify_signature(raw, sig, "s", now=1_100)
    assert not verify_signature(raw, sig, "s", now=1_000 + 301)
    assert not verify_signature(raw, sig, "other", now=1_100)


def test_retention_purge(pro):
    with SessionLocal() as db:
        ws_id = _ws_id(pro)
        before = db.scalar(select(func.count()).select_from(LogEntry).where(LogEntry.workspace_id == ws_id))
        assert before > 0
        purge_old_data(db, now=datetime.now() + timedelta(days=400))
        for model in (LogEntry, AppEvent, CrashGroup):
            assert db.scalar(select(func.count()).select_from(model).where(model.workspace_id == ws_id)) == 0
        assert db.scalar(
            select(func.count()).select_from(PushCampaign).where(PushCampaign.workspace_id == ws_id)
        )


def _app_user(app_id: int, external_id: str) -> AppUser | None:
    with SessionLocal() as db:
        return db.scalar(
            select(AppUser).where(AppUser.application_id == app_id, AppUser.external_id == external_id)
        )


def test_identify_keeps_the_sent_signup_and_last_seen_times(pro, anon):
    app_id, key = _new_app(pro, "Backend App")
    h = {"X-DevPulse-Key": key}
    joined = datetime.now() - timedelta(days=200)
    seen = datetime.now() - timedelta(days=40)
    r = anon.post(
        "/api/ingest/v1/identify",
        headers=h,
        json={"user_id": "u1", "first_seen_at": joined.isoformat(), "last_seen_at": seen.isoformat()},
    )
    assert r.status_code == 202, r.text
    u = _app_user(app_id, "u1")
    assert abs((u.first_seen_at - joined).total_seconds()) < 1
    assert abs((u.last_seen_at - seen).total_seconds()) < 1

    # An older last_seen does not move it back; a later signup time does not move the signup forward.
    anon.post(
        "/api/ingest/v1/identify",
        headers=h,
        json={
            "user_id": "u1",
            "first_seen_at": (joined + timedelta(days=5)).isoformat(),
            "last_seen_at": (seen - timedelta(days=5)).isoformat(),
        },
    )
    u = _app_user(app_id, "u1")
    assert abs((u.first_seen_at - joined).total_seconds()) < 1
    assert abs((u.last_seen_at - seen).total_seconds()) < 1

    # Times in the future are kept at now.
    anon.post(
        "/api/ingest/v1/identify",
        headers=h,
        json={"user_id": "u2", "first_seen_at": (datetime.now() + timedelta(days=3)).isoformat()},
    )
    u = _app_user(app_id, "u2")
    assert u.first_seen_at <= datetime.now() and u.last_seen_at >= u.first_seen_at


def test_identify_batch(pro, anon):
    app_id, key = _new_app(pro, "Batch App")
    h = {"X-DevPulse-Key": key}
    users = [
        {
            "user_id": f"b{i}",
            "email": f"b{i}@example.com",
            "first_seen_at": (datetime.now() - timedelta(days=i)).isoformat(),
            "last_seen_at": (datetime.now() - timedelta(hours=i)).isoformat(),
            "premium": {"active": i % 2 == 0, "source": "store"},
        }
        for i in range(100)
    ]
    r = anon.post("/api/ingest/v1/identify/batch", headers=h, json={"users": users})
    assert r.status_code == 202, r.text
    assert r.json() == {"accepted": 100, "deleted": 0}
    assert _app_user(app_id, "b10").email == "b10@example.com"
    assert _app_user(app_id, "b10").premium is True

    # Sending the same users again updates them instead of adding more.
    r = anon.post("/api/ingest/v1/identify/batch", headers=h, json={"users": users[:10]})
    assert r.json() == {"accepted": 10, "deleted": 0}
    with SessionLocal() as db:
        n = db.scalar(select(func.count()).select_from(AppUser).where(AppUser.application_id == app_id))
    assert n == 100

    # At most 100 per request; a wrong key is refused.
    big = [{"user_id": f"x{i}"} for i in range(101)]
    assert anon.post("/api/ingest/v1/identify/batch", headers=h, json={"users": big}).status_code == 422
    bad = {"X-DevPulse-Key": "dpk_wrong"}
    assert (
        anon.post("/api/ingest/v1/identify/batch", headers=bad, json={"users": users[:1]}).status_code == 401
    )


def test_premium_end_date_in_the_future_is_kept(pro, anon):
    app_id, key = _new_app(pro, "Premium App")
    until = datetime.now().astimezone() + timedelta(days=30)
    r = anon.post(
        "/api/ingest/v1/identify",
        headers={"X-DevPulse-Key": key},
        json={"user_id": "p1", "premium": {"active": True, "source": "store", "until": until.isoformat()}},
    )
    assert r.status_code == 202, r.text
    u = _app_user(app_id, "p1")
    assert abs((u.premium_until - until.replace(tzinfo=None)).total_seconds()) < 1
    users = pro.get(f"/api/audience/users?application_id={app_id}").json()["items"]
    assert next(x for x in users if x["external_id"] == "p1")["premium"] is True
